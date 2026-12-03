import { describe, it, expect } from 'vitest';
import { SCORE } from '../../src/config.js';
import { howToPlaySections } from '../../src/ui/how-to-play.js';

const text = (sections) => sections.flatMap((s) => [s.title, ...s.lines, ...(s.bonuses ?? []).flatMap((b) => [b.name, b.points, b.text])]).join('\n');

describe('how-to-play content', () => {
  it('covers swapping, matching, chains, the bonuses and the Collection, in that order', () => {
    const ids = howToPlaySections({ minMatchSize: 4, swapMode: 'moore' }).map((s) => s.id);
    expect(ids).toEqual(['swap', 'match', 'chain', 'bonus', 'collection', 'endless']);
  });

  it('says how many cubes make a match under the current rules', () => {
    for (const n of [3, 4, 5]) {
      const match = howToPlaySections({ minMatchSize: n, swapMode: 'neumann' }).find((s) => s.id === 'match');
      expect(match.title).toBe(`Match ${n} or more`);
      expect(match.lines[0]).toContain(`When ${n} or more cubes`);
    }
  });

  it('says which cubes can swap under the current swap mode, and that edges join the walls', () => {
    const swapText = (swapMode) => howToPlaySections({ minMatchSize: 3, swapMode }).find((s) => s.id === 'swap').lines[0];
    expect(swapText('neumann')).toContain('above, below or beside');
    expect(swapText('moore')).toContain('diagonals');
    expect(swapText('free')).toContain('any other cube');
    expect(swapText('unknown')).toBe(swapText('neumann'));
    const swap = howToPlaySections({ minMatchSize: 3, swapMode: 'moore' }).find((s) => s.id === 'swap');
    expect(swap.lines.join(' ')).toMatch(/across the edge/);
    expect(swap.diagram).toBe(true);
  });

  it('lists every bonus with the points config.js gives it', () => {
    const { bonuses } = howToPlaySections({ minMatchSize: 3, swapMode: 'moore' }).find((s) => s.id === 'bonus');
    expect(bonuses.map((b) => [b.name, b.points])).toEqual([
      ['Smart Move', `+${SCORE.smartMove}`],
      ['Line Clear', `+${SCORE.perLineClear} each`],
      ['Triple Threat', `+${SCORE.tripleThreat}`],
      ['Boxed In', `+${SCORE.boxedIn}`],
      ['Panel Clear', `+${SCORE.panelClear}`],
    ]);
  });

  it('has no placeholder left in it', () => {
    for (const swapMode of ['neumann', 'moore', 'free']) {
      expect(text(howToPlaySections({ minMatchSize: 3, swapMode }))).not.toMatch(/undefined|NaN|\$\{/);
    }
  });
});
