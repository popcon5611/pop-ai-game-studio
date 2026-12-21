import type { AssetReference } from '../schema/projectSchema.js';

export const BUILTIN_AUDIO_ASSETS: AssetReference[] = [
  { id: 'ast_aud_coin', name: 'SFX Coin Pickup', category: 'audio', relativePath: '/builtin-audio/sfx_coin.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'coin', 'collect'] },
  { id: 'ast_aud_jump', name: 'SFX Jump', category: 'audio', relativePath: '/builtin-audio/sfx_jump.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'jump', 'platformer'] },
  { id: 'ast_aud_hit', name: 'SFX Hit / Damage', category: 'audio', relativePath: '/builtin-audio/sfx_hit.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'hit', 'damage'] },
  { id: 'ast_aud_win', name: 'SFX Victory Fanfare', category: 'audio', relativePath: '/builtin-audio/sfx_win.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'win', 'fanfare'] },
  { id: 'ast_aud_portal', name: 'SFX Portal Warp', category: 'audio', relativePath: '/builtin-audio/sfx_portal.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'portal', 'teleport'] },
  { id: 'ast_aud_click', name: 'SFX UI Click', category: 'audio', relativePath: '/builtin-audio/sfx_click.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'sfx', 'ui', 'click'] },
  { id: 'ast_aud_bgm_village', name: 'BGM Village Loop', category: 'audio', relativePath: '/builtin-audio/bgm_village_loop.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'bgm', 'village', 'loop'] },
  { id: 'ast_aud_bgm_dungeon', name: 'BGM Dungeon Loop', category: 'audio', relativePath: '/builtin-audio/bgm_dungeon_loop.wav', mimeType: 'audio/wav', isSpriteSheet: false, frameCount: 1, source: 'POP Studio Procedural CC0', license: 'CC0-1.0', tags: ['audio', 'bgm', 'dungeon', 'loop'] },
];
