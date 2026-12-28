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
    description: 'Confident swagger stride forward with rolling shoulders & rising aura.',
  },
  {
    id: 'mass_step_dance',
    name: 'Mass Step Dance',
    description: 'High-energy Tollywood hook step bounce with alternating hip & fist swings.',
  },
  {
    id: 'electric_power_up',
    name: 'Electric Power-Up',
    description: 'Power crouch charging into an explosive chest-out sky roar.',
  },
  {
    id: 'thunder_drop',
    name: 'Thunder Drop',
    description: 'Superhero crouch slam landing into crackling high-volt guard.',
  },
  {
    id: 'shadow_boxing',
    name: 'Shadow Boxing',
    description: 'Crisp jab-cross-uppercut-slip combination with active footwork.',
  },
  {
    id: 'dappu_groove',
    name: 'Dappu Groove',
    description: 'Rhythmic Telugu dappu beat shoulder pop, head nod & crowd hype.',
  },
  {
    id: 'hero_salute',
    name: 'Hero Entry Pose',
    description: 'Slow swagger turn, neck roll & confident raised-fist salute.',
  },
];
