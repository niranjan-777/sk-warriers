import { IntroAnimId } from '../types';

export interface IntroAnimMeta {
  id: IntroAnimId;
  name: string;
  description: string;
}

export const INTRO_ANIM_PRESETS: IntroAnimMeta[] = [
  {
    id: 'aura_walk',
    name: 'Aura Walk',
    description: 'Confident swagger stride forward with rolling shoulders & rising power surge.',
  },
  {
    id: 'whip_spin',
    name: 'Electric Whip Spin',
    description: 'Rapid swirling whip flourish overhead with agile footwork and electric crackle.',
  },
  {
    id: 'mass_step_dance',
    name: 'Mass Step Dance',
    description: 'High-energy Tollywood hook step bounce with alternating hip & fist swings.',
  },
  {
    id: 'thunder_drop',
    name: 'Thunder Drop Pose',
    description: 'Superhero aerial drop slam into crackling high-volt combat guard.',
  },
  {
    id: 'boss_stance',
    name: 'Heavy Boss Stance',
    description: 'Towering grounded transformer-shield brace with menacing power flex.',
  },
  {
    id: 'dappu_groove',
    name: 'Mass Beat Dance',
    description: 'Rhythmic Telugu dappu-teenmar shoulder pop, head nod & crowd hype.',
  },
  {
    id: 'shadow_boxing',
    name: 'High-Speed Shadow Box',
    description: 'Crisp jab-cross-uppercut-slip combination with active boxer footwork.',
  },
  {
    id: 'hero_salute',
    name: 'Heroic Aura Walk',
    description: 'Regal stride, confident neck roll & raised-fist captain salute.',
  },
  {
    id: 'electric_power_up',
    name: 'Electric Power-Up',
    description: 'Power crouch charging into an explosive chest-out sky surge.',
  },
];
