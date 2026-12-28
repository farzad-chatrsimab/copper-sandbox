/** The ready-made circuit (or the challenge) that is on the bench, for the card beside it. */
export interface LessonRef {
  kind: 'scenario' | 'challenge';
  id: string;
}

/** What was saved in the browser, if it still makes sense. */
export function asLesson(raw: unknown): LessonRef | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { kind, id } = raw as Partial<LessonRef>;
  return (kind === 'scenario' || kind === 'challenge') && typeof id === 'string' ? { kind, id } : null;
}

class Lesson {
  current = $state.raw<LessonRef | null>(null);
  /** The card is showing (and not only a button to bring it back). */
  open = $state(true);
}

export const lesson = new Lesson();
