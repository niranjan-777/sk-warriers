import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AUDIO_DIR } from './store';
import { Gender } from './types';

export interface TtsResult {
  ok: boolean;
  provider: 'elevenlabs' | 'google' | 'client_webspeech_fallback';
  audioUrl?: string;
  fallbackText: string;
  gender: Gender;
  message?: string;
}

/**
 * Synthesizes resonant Indian-accented voice clips using ElevenLabs or Google Cloud TTS
 * when API keys are supplied in environment variables. Gracefully returns a metadata
 * fallback so the client routes Web Speech API through its Web Audio bass-boost chain.
 */
export async function synthesizeVoice(text: string, gender: Gender): Promise<TtsResult> {
  const cleanText = text.trim().slice(0, 220);
  if (!cleanText) {
    return {
      ok: false,
      provider: 'client_webspeech_fallback',
      fallbackText: '',
      gender,
      message: 'Empty text provided',
    };
  }

  const hash = crypto
    .createHash('sha1')
    .update(`${gender}:${cleanText}`)
    .digest('hex')
    .slice(0, 12);
  const fileName = `tts_${gender}_${hash}.mp3`;
  const filePath = path.join(AUDIO_DIR, fileName);
  const publicUrl = `/uploads/audio/${fileName}`;

  if (fs.existsSync(filePath)) {
    return {
      ok: true,
      provider: process.env.ELEVENLABS_API_KEY ? 'elevenlabs' : 'google',
      audioUrl: publicUrl,
      fallbackText: cleanText,
      gender,
    };
  }

  // 1) ElevenLabs hook
  const elevenKey = process.env.ELEVENLABS_API_KEY;
  if (elevenKey) {
    const voiceId =
      gender === 'male'
        ? process.env.ELEVENLABS_MALE_VOICE_ID || 'pNInz6obpgDQGcFmaJgB' // Adam (deep bass)
        : process.env.ELEVENLABS_FEMALE_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL'; // Sarah
    try {
      const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': elevenKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.42,
            similarity_boost: 0.8,
            style: 0.55,
            use_speaker_boost: true,
          },
        }),
      });
      if (resp.ok) {
        const buffer = Buffer.from(await resp.arrayBuffer());
        fs.writeFileSync(filePath, buffer);
        return {
          ok: true,
          provider: 'elevenlabs',
          audioUrl: publicUrl,
          fallbackText: cleanText,
          gender,
        };
      }
      console.warn('[tts] ElevenLabs returned status', resp.status);
    } catch (err) {
      console.warn('[tts] ElevenLabs error', err);
    }
  }

  // 2) Google Cloud TTS hook (Indian English en-IN voices)
  const googleKey = process.env.GOOGLE_TTS_API_KEY;
  if (googleKey) {
    try {
      const resp = await fetch(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(googleKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: { text: cleanText },
            voice: {
              languageCode: 'en-IN',
              name: gender === 'male' ? 'en-IN-Neural2-B' : 'en-IN-Neural2-A',
              ssmlGender: gender === 'male' ? 'MALE' : 'FEMALE',
            },
            audioConfig: {
              audioEncoding: 'MP3',
              pitch: gender === 'male' ? -4.0 : -1.0,
              speakingRate: 1.04,
            },
          }),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as { audioContent?: string };
        if (json.audioContent) {
          fs.writeFileSync(filePath, Buffer.from(json.audioContent, 'base64'));
          return {
            ok: true,
            provider: 'google',
            audioUrl: publicUrl,
            fallbackText: cleanText,
            gender,
          };
        }
      }
      console.warn('[tts] Google TTS returned status', resp.status);
    } catch (err) {
      console.warn('[tts] Google TTS error', err);
    }
  }

  return {
    ok: true,
    provider: 'client_webspeech_fallback',
    fallbackText: cleanText,
    gender,
    message:
      'No ELEVENLABS_API_KEY or GOOGLE_TTS_API_KEY set; using deep bass-boosted browser AI voice fallback.',
  };
}
