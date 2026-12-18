import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_ID as CATALOG_DEFAULT, GAME_CATALOG as CLIENT_CATALOG } from './catalog.ts';
import { DEFAULT_GAME_ID as SERVER_DEFAULT, GAME_CATALOG as SERVER_CATALOG } from './serverRegistry.ts';

describe('shared/catalog parity', () => {
  it('matches serverRegistry metadata byte-for-byte so the client bundle stays slim', () => {
    expect(CATALOG_DEFAULT).toBe(SERVER_DEFAULT);
    expect(CLIENT_CATALOG).toEqual(SERVER_CATALOG);
  });
});
