/** Tries a circuit out for a challenge, away from the page: some of them take a second or two. */
import type { Circuit } from '../../engine';
import { judge } from './attempt';
import { findChallenge } from './index';

self.onmessage = (e: MessageEvent<{ id: string; circuit: Circuit }>) => {
  const { id, circuit } = e.data;
  (self as unknown as { postMessage(m: unknown): void }).postMessage(judge(findChallenge(id)!, circuit));
};
