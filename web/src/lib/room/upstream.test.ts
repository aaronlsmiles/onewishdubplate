import { describe, expect, it } from 'vitest';
import { RUNWAY_API_BASE } from '@owd/engine/runway';
import { anthropicBase, ANTHROPIC_BASE, FAKE_OUTPUT, LOCAL_ORIGIN, outputUrl, runwayBase } from './upstream';

// These tests run in a build that is not local (PUBLIC_OWD_STAGE is unset), which is what every stage build is: the overrides do nothing.
// tools/check-stage.ts proves, on the built Worker, that their code is gone altogether.
describe('the upstream base URLs outside a local build', () => {
  const fake = { LOCAL_ANTHROPIC_BASE: 'http://127.0.0.1:4390', LOCAL_RUNWAY_BASE: 'http://127.0.0.1:4390' };
  it('are the real APIs, whatever the env says', () => {
    expect(anthropicBase(fake)).toBe(ANTHROPIC_BASE);
    expect(anthropicBase({ LOCAL_ANTHROPIC_BASE: 'https://evil.example' })).toBe('https://api.anthropic.com');
    expect(runwayBase(fake)).toBe(RUNWAY_API_BASE);
    expect(runwayBase({ LOCAL_RUNWAY_BASE: 'https://evil.example' })).toBe(RUNWAY_API_BASE);
  });
  it('fetch a draft from the address Runway gave, never from the fake', () => {
    expect(outputUrl(`${FAKE_OUTPUT}fk-wished-1.mp4`, fake)).toBe(`${FAKE_OUTPUT}fk-wished-1.mp4`);
    expect(outputUrl('https://dnznrvs05pmza.cloudfront.net/x.mp4', fake)).toBe('https://dnznrvs05pmza.cloudfront.net/x.mp4');
  });
  it('would accept, even in a local build, only this machine over plain http', () => {
    for (const ok of ['http://127.0.0.1:4390', 'http://localhost:4390', 'http://localhost']) expect(LOCAL_ORIGIN.test(ok)).toBe(true);
    for (const no of ['https://127.0.0.1:4390', 'http://127.0.0.1.evil.example', 'http://evil.example', 'http://127.0.0.1:4390/x', 'http://user@127.0.0.1', 'http://[::1]:4390']) expect(LOCAL_ORIGIN.test(no)).toBe(false);
  });
});
