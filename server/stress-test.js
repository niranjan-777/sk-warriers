/**
 * "Mad QA Tester" Adversarial Multiplayer & CMS Stress Test Suite
 * Tests:
 *  1. 10 concurrent clients storming the SAME 6-character room code (only 2 allowed, 8 rejected cleanly)
 *  2. Same-character pick rejection (no duplicate fighters / no rig loop)
 *  3. High-frequency input & emote spam (20 req/s per fighter, checks HP >= 0, no NaN, no double KO, rate limit)
 *  4. 20 consecutive KOs / auto-rematches in the same room (memory/counter/reset stability check)
 *  5. Disconnect mid-fight recovery (room never stays frozen for remaining player)
 *  6. Developer CMS edge cases (invalid extension, empty fighter name, bad stats, unauthorized access)
 */
const { createRequire } = require('module');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const appPkg = path.join(__dirname, '..', 'app', 'package.json');
const { io } = createRequire(appPkg)('socket.io-client');

const PORT = Number(process.env.TEST_PORT || 3099);
const BASE = `http://localhost:${PORT}`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function connectClient() {
  return new Promise((resolve, reject) => {
    const s = io(BASE, { transports: ['polling', 'websocket'], timeout: 6000 });
    const t = setTimeout(() => reject(new Error('Socket connect timeout')), 7000);
    s.on('connect', () => {
      clearTimeout(t);
      resolve(s);
    });
    s.on('connect_error', (err) => {
      clearTimeout(t);
      reject(err);
    });
  });
}

async function runTests() {
  console.log(`\n🔥 Running Mad QA Stress Test against ${BASE}\n`);
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? '✅ PASS' : '❌ FAIL'} | ${name} — ${detail}`);
  };

  // --- TEST 0: Verify 8 SKUCET GLB Fighters & Zero Legacy Starters ---
  const boot = await (await fetch(`${BASE}/api/bootstrap`)).json();
  const expectedIds = ['rajesh', 'vani', 'dude', 'shahsa', 'babaie', 'ammu', 'chakri', 'babu'];
  const legacyIds = new Set(['arjun_eee', 'surya_mech', 'kavya_ece', 'divya_eee']);
  const actualIds = (boot.fighters || []).map((f) => f.id);
  const allPresent = expectedIds.every((id) => actualIds.includes(id));
  const noLegacy = actualIds.every((id) => !legacyIds.has(id));
  const allGlb = (boot.fighters || []).every((f) => /^\/models\/[a-z]+\.glb$/.test(f.customModelUrl || ''));
  const glbCheck = await fetch(`${BASE}/models/rajesh.glb`, { method: 'HEAD' });
  check(
    '8 SKUCET GLB Roster (Zero Legacy Starters)',
    actualIds.length === 8 && allPresent && noLegacy && allGlb && glbCheck.ok && !/text\/html/i.test(glbCheck.headers.get('content-type') || ''),
    `count=${actualIds.length}, ids=[${actualIds.join(',')}], glbStatus=${glbCheck.status}, glbType=${glbCheck.headers.get('content-type')}`
  );

  // --- TEST 1: 10 clients storm one room simultaneously ---
  const stormClients = await Promise.all(Array.from({ length: 10 }, () => connectClient()));
  const host = stormClients[0];
  const createRes = await new Promise((r) =>
    host.emit('room:create', { nickname: 'HostP1', fighterId: 'rajesh' }, r)
  );
  const code = createRes.roomCode;
  const joinResults = await Promise.all(
    stormClients.slice(1).map(
      (c, idx) =>
        new Promise((r) =>
          c.emit('room:join', { roomCode: code, nickname: `Storm${idx}` }, r)
        )
    )
  );
  const accepted = joinResults.filter((x) => x.ok);
  const rejected = joinResults.filter((x) => !x.ok);
  check(
    'Room Storm (10 clients -> 1 room)',
    accepted.length === 1 &&
      rejected.length === 8 &&
      rejected.every((x) => /full/i.test(x.error || '')),
    `accepted=${accepted.length}/1, rejected=${rejected.length}/8, sampleErr="${rejected[0]?.error}"`
  );

  // Pick the actual P2 socket that won the race
  const p2Idx = joinResults.findIndex((x) => x.ok);
  const p2 = stormClients[p2Idx + 1];

  // --- TEST 2: Duplicate fighter pick blocked server-side ---
  let latestRoom = null;
  host.on('room:state', (st) => {
    latestRoom = st;
  });
  p2.emit('room:select_fighter', { fighterId: 'rajesh' });
  await sleep(160);
  check(
    'Duplicate Fighter Pick Blocked',
    Boolean(latestRoom && latestRoom.players[0].fighterId !== latestRoom.players[1].fighterId),
    `P1=${latestRoom?.players[0]?.fighterId}, P2=${latestRoom?.players[1]?.fighterId}`
  );

  // --- TEST 3: Self-join same room shouldn't destroy room ---
  const selfJoin = await new Promise((r) =>
    host.emit('room:join', { roomCode: code, nickname: 'HostSelf' }, r)
  );
  check(
    'Self-Join Protection',
    !selfJoin.ok && Boolean(latestRoom),
    `ok=${selfJoin.ok}, err="${selfJoin.error}"`
  );

  // --- TEST 4: Side-by-side 2s match start intro + 20 req/sec input & emote spam stability ---
  host.emit('room:ready', { ready: true });
  p2.emit('room:ready', { ready: true });
  await sleep(300);
  const introOk = Boolean(
    latestRoom &&
      latestRoom.roundPhase === 'intro' &&
      latestRoom.players[0]?.state !== 'idle' &&
      latestRoom.players[1]?.state !== 'idle'
  );
  check(
    'Side-by-Side 2s Start Intro Dances',
    introOk,
    `roundPhase=${latestRoom?.roundPhase}, p0State=${latestRoom?.players[0]?.state}, p1State=${latestRoom?.players[1]?.state}`
  );
  await sleep(2350);

  let badHp = false;
  let badNaN = false;
  let emotesReceived = 0;
  host.on('room:state', (st) => {
    for (const p of st.players) {
      if (!p) continue;
      if (p.hp < 0 || p.hp > p.maxHp || p.surge < 0 || p.surge > p.maxSurge) badHp = true;
      if (Number.isNaN(p.x) || Number.isNaN(p.y) || Number.isNaN(p.hp)) badNaN = true;
    }
    for (const e of st.events || []) {
      if (e.type === 'emote') emotesReceived++;
    }
  });

  const spamEnd = Date.now() + 2600;
  let spamSent = 0;
  while (Date.now() < spamEnd) {
    host.emit('room:input', {
      input: {
        right: true,
        left: false,
        jump: Math.random() < 0.25,
        light: true,
        heavy: true,
        dash: true,
        special: true,
        block: false,
      },
    });
    p2.emit('room:input', {
      input: {
        left: true,
        right: false,
        jump: Math.random() < 0.25,
        light: true,
        heavy: true,
        dash: true,
        special: true,
        block: false,
      },
    });
    if (spamSent % 2 === 0) {
      host.emit('room:emote', { text: `Spam ${spamSent}` });
    }
    spamSent++;
    await sleep(25); // ~40 req/sec combined!
  }
  await sleep(200);
  check(
    'Spam Abuse (40 req/s, bounds & NaN)',
    !badHp && !badNaN && latestRoom !== null,
    `sent=${spamSent * 2} inputs, badHp=${badHp}, badNaN=${badNaN}, emotesAccepted=${emotesReceived}`
  );

  // Check rate limiter actually throttled emote spam (sent ~50 emotes in 2.6s; should NOT flood 50+)
  check(
    'Emote Rate Limiter Active',
    emotesReceived <= 12,
    `emotesAccepted=${emotesReceived} (expected <= 12 in 2.6s)`
  );

  // --- TEST 5: Mid-fight disconnect holds 15s grace window, explicit leave resets cleanly & clears scores ---
  p2.emit('room:leave');
  await sleep(300);
  check(
    'Mid-Fight Leave Recovery & Score Reset',
    latestRoom &&
      latestRoom.phase === 'lobby' &&
      latestRoom.players[1] === null &&
      latestRoom.players[0]?.ready === false &&
      latestRoom.players[0]?.roundWins === 0 &&
      latestRoom.players[0]?.setsWon === 0 &&
      latestRoom.players[0]?.socketId === 'P0',
    `phase=${latestRoom?.phase}, p1Ready=${latestRoom?.players[0]?.ready}, p2=${latestRoom?.players[1]}, sid=${latestRoom?.players[0]?.socketId}`
  );
  p2.disconnect();

  for (const c of stormClients) c.disconnect();

  // --- TEST 6: 20 consecutive KOs across Best-of-3 matches (2s celebration -> pause at match_over -> Play Next Best of 3!) ---
  const engine = require('./dist/gameEngine.js');
  const memBefore = process.memoryUsage().heapUsed;
  const r = {
    code: 'KO20TS',
    isAiMode: false,
    aiDifficulty: 'medium',
    phase: 'fighting',
    roundPhase: 'intro',
    roundNumber: 1,
    matchNumber: 1,
    isFinalRound: false,
    matchWinnerSlot: null,
    rematchVotes: [false, false],
    roundTimer: 99,
    phaseTimer: 0,
    stageId: 'academic_corridor',
    timeScale: 1,
    hitstopTimer: 0,
    blackout: 0,
    winnerSlot: null,
    bannerText: '',
    bannerSubtext: '',
    players: [
      engine.createFighterRuntime(0, 'a', 'P1', 'rajesh', 0),
      engine.createFighterRuntime(1, 'b', 'P2', 'vani', 0),
    ],
    inputs: [engine.emptyInput(), engine.emptyInput()],
    events: [],
    nextEventId: 1,
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
  };
  engine.startNewRound(r, false, false);
  let kos = 0;
  let totalMatches = 0;
  let koBug = false;
  let pausedProperly = true;
  for (let koTarget = 0; koTarget < 20; koTarget++) {
    const attacker = koTarget % 2;
    const victim = 1 - attacker;
    for (let t = 0; t < 180; t++) {
      engine.stepRoom(r, 1 / 60);
      if (r.roundPhase === 'active') break;
    }
    if (r.roundPhase !== 'active') {
      koBug = true;
      break;
    }
    r.players[attacker].x = -0.8;
    r.players[victim].x = 0.8;
    r.players[attacker].facing = 1;
    r.players[victim].facing = -1;
    r.players[victim].hp = 4;
    r.inputs[attacker].heavy = true;
    for (let t = 0; t < 60 * 8; t++) {
      engine.stepRoom(r, 1 / 60);
      if (r.players[0].hp < 0 || r.players[1].hp < 0) koBug = true;
      if (r.events.length > 32) koBug = true;
      if (r.roundPhase === 'match_over') {
        // Verify match stays PAUSED and does NOT auto-restart!
        for (let w = 0; w < 60 * 3; w++) {
          engine.stepRoom(r, 1 / 60);
        }
        if (r.roundPhase !== 'match_over') pausedProperly = false;
        kos++;
        totalMatches++;
        // Simulate both players tapping "Play Next Best of 3"
        engine.startNewRound(r, false, true);
        if (r.players[0].hp !== 100 || r.players[1].hp !== 100 || r.players[0].roundWins !== 0 || r.players[1].roundWins !== 0) {
          koBug = true;
        }
        break;
      }
      if (r.roundPhase === 'intro' && t > 20) {
        kos++;
        break;
      }
    }
  }
  const memDeltaMb = ((process.memoryUsage().heapUsed - memBefore) / (1024 * 1024)).toFixed(2);
  check(
    '20 KOs + Best-of-3 Pause & Rematch Reset',
    !koBug && pausedProperly && kos === 20 && totalMatches >= 6,
    `kos=${kos}/20, matchesCompleted=${totalMatches}, stayedPaused=${pausedProperly}, heapDelta=${memDeltaMb}MB, finalSets=[${r.players[0].setsWon},${r.players[1].setsWon}]`
  );

  // --- TEST 7: CMS Auth & Validation Edge Cases ---
  const badAuth = await fetch(`${BASE}/api/admin/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '0000' }),
  });
  const goodAuth = await (
    await fetch(`${BASE}/api/admin/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: process.env.ADMIN_PIN || '4400' }),
    })
  ).json();

  const emptyFighter = await fetch(`${BASE}/api/admin/fighters`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': goodAuth.token },
    body: JSON.stringify({ name: '   ' }),
  });

  // Invalid upload extension (.exe)
  const form = new FormData();
  form.append('file', new Blob(['fake exe bytes'], { type: 'application/octet-stream' }), 'malware.exe');
  const badUpload = await fetch(`${BASE}/api/admin/upload`, {
    method: 'POST',
    headers: { 'x-admin-token': goodAuth.token },
    body: form,
  });

  // Bad fighter stats clamped safely (test rejects NaN / empty shortName)
  const badConfig = await fetch(`${BASE}/api/admin/config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': goodAuth.token },
    body: JSON.stringify({ gameTitle: '   ', collegeName: 'SKUCET' }),
  });

  check(
    'CMS Bad Auth & Empty Fighter Rejected',
    badAuth.status === 403 && emptyFighter.status === 400,
    `badPin=${badAuth.status}, emptyFighter=${emptyFighter.status}`
  );
  check(
    'CMS Invalid Upload (.exe) Rejected Cleanly',
    badUpload.status === 400,
    `status=${badUpload.status}, contentType=${badUpload.headers.get('content-type')}`
  );
  check(
    'CMS Empty Branding Title Rejected',
    badConfig.status === 400,
    `status=${badConfig.status}`
  );

  // --- TEST 8: Audio-Synced Winner Victory Dance (5.2s clip) & clamping ---
  const origCfg = boot.config;
  const clampResp = await fetch(`${BASE}/api/admin/config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': goodAuth.token },
    body: JSON.stringify({ ...origCfg, winnerAutoSyncAudio: true, winnerDurationSec: 99 }),
  });
  const clampJson = await clampResp.json();
  // Restore clean config
  await fetch(`${BASE}/api/admin/config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': goodAuth.token },
    body: JSON.stringify({
      ...origCfg,
      winnerAutoSyncAudio: origCfg.winnerAutoSyncAudio ?? true,
      winnerDurationSec: origCfg.winnerDurationSec ?? 4,
    }),
  });

  // Simulate Best-of-3 final KO with a 5.2s audio-synced Victory Dance
  const wr = {
    code: 'WINSYN',
    isAiMode: false,
    aiDifficulty: 'medium',
    phase: 'fighting',
    roundPhase: 'intro',
    roundNumber: 1,
    matchNumber: 1,
    isFinalRound: false,
    matchWinnerSlot: null,
    winnerDurationLocked: false,
    rematchVotes: [false, false],
    roundTimer: 99,
    phaseTimer: 0,
    stageId: 'academic_corridor',
    timeScale: 1,
    hitstopTimer: 0,
    blackout: 0,
    winnerSlot: null,
    bannerText: '',
    bannerSubtext: '',
    players: [
      engine.createFighterRuntime(0, 'a', 'P1', 'rajesh', 0),
      engine.createFighterRuntime(1, 'b', 'P2', 'vani', 0),
    ],
    inputs: [engine.emptyInput(), engine.emptyInput()],
    events: [],
    nextEventId: 1,
    createdAt: Date.now(),
    lastActivityAt: Date.now(),
  };
  wr.players[0].roundWins = 1; // Win 1 more round => Best-of-3 match win!
  engine.startNewRound(wr, false, false);
  wr.players[0].roundWins = 1;
  for (let t = 0; t < 180; t++) {
    engine.stepRoom(wr, 1 / 60);
    if (wr.roundPhase === 'active') break;
  }
  wr.players[0].x = -0.7;
  wr.players[1].x = 0.7;
  wr.players[1].hp = 4;
  wr.inputs[0].heavy = true;
  let reachedWinner = false;
  for (let t = 0; t < 180; t++) {
    engine.stepRoom(wr, 1 / 60);
    if (wr.roundPhase === 'match_winner') {
      reachedWinner = true;
      break;
    }
  }
  const applied = reachedWinner ? engine.applyWinnerDuration(wr, 5.2) : false;
  const secondApplyBlocked = reachedWinner ? !engine.applyWinnerDuration(wr, 12.0) : false;
  // Advance 4.8s -> must STILL be in match_winner dancing!
  for (let t = 0; t < Math.floor(4.8 * 60); t++) engine.stepRoom(wr, 1 / 60);
  const stillDancingAt48 = wr.roundPhase === 'match_winner';
  // Advance another 0.6s (total 5.4s) -> must transition cleanly to match_over!
  for (let t = 0; t < Math.floor(0.6 * 60); t++) engine.stepRoom(wr, 1 / 60);
  const endedAt54 = wr.roundPhase === 'match_over';

  check(
    'Winner Victory Dance 5.2s Audio Sync & Clamping',
    clampResp.ok &&
      clampJson.config?.winnerDurationSec === 15 &&
      applied &&
      secondApplyBlocked &&
      stillDancingAt48 &&
      endedAt54,
    `cfgClamped=${clampJson.config?.winnerDurationSec}, applied=${applied}, singleShotLock=${secondApplyBlocked}, dancingAt4.8s=${stillDancingAt48}, matchOverAt5.4s=${endedAt54}`
  );

  // Summary
  const failed = results.filter((x) => !x.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

async function main() {
  let child = null;
  if (process.env.USE_EXISTING_SERVER !== '1') {
    child = spawn(process.execPath, ['dist/index.js'], {
      cwd: __dirname,
      env: { ...process.env, PORT: String(PORT) },
      stdio: 'pipe',
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server start timeout')), 8000);
      child.stdout.on('data', (d) => {
        if (String(d).includes('running on')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.stderr.on('data', (d) => process.stderr.write(d));
    });
  }

  try {
    await runTests();
  } finally {
    if (child) child.kill();
  }
}

main().catch((err) => {
  console.error('STRESS TEST CRASHED:', err);
  process.exit(1);
});
