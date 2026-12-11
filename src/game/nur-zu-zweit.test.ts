import packIx from '../../public/levels/enigma/enigma_ix.json?raw';
import packVi from '../../public/levels/enigma/enigma_vi.json?raw';
import { describe, expect, it } from 'vitest';
import { istKoopLevel } from '../mehrspieler';
import { startLuaNode } from '../lua/node';
import { parseLevel, type LevelFile } from './level';
import { GameSession, type StartLua } from './session';

const startLua: StartLua = (code, host, libs, oldApi) => startLuaNode(code, host, libs, oldApi);
const levels = (pack: string): LevelFile[] => (JSON.parse(pack) as { levels: LevelFile[] }).levels;

/** Enigma's network-only levels (el:single="false") come in as "two players only" (user decision 11.12.2026). */
describe('levels only for two (In the Middle, Light Life)', () => {
  const zwei = [levels(packVi).find((l) => l.title === 'In the Middle')!, levels(packIx).find((l) => l.title === 'Light Life')!];

  it('are in their packs, marked, and offered for "Gemeinsam" (a steerable white marble)', () => {
    for (const l of zwei) {
      expect(l, 'Level fehlt').toBeDefined();
      expect(l.twoPlayersOnly).toBe(true);
      expect(istKoopLevel(l)).toBe(true);
      expect(parseLevel(l).twoPlayersOnly).toBe(true);
    }
  });

  it('load as a session with two steerable marbles', async () => {
    for (const l of zwei) {
      const s = await GameSession.create(l, { seed: 1, startLua });
      expect(s.physics.steerable).toBe(2);
    }
  });

  it('no other level is marked', () => {
    const marked = [...levels(packIx), ...levels(packVi)].filter((l) => l.twoPlayersOnly).map((l) => l.title);
    expect(marked.sort()).toEqual(['In the Middle', 'Light Life']);
  });
});
