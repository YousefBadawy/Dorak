/** Springs only. Taps and small parts use SPRING; sheets and big surfaces use SHEET. */
export const SPRING = { type: 'spring', stiffness: 500, damping: 38 } as const;
export const SHEET = { type: 'spring', stiffness: 260, damping: 30 } as const;
/** Crossfades of text. */
export const FADE = { duration: 0.2, ease: [0.2, 0, 0, 1] } as const;

/** Apple system colours: the only colours on the queue screen. */
export const TONE = { calm: '#000000', soon: '#FF9500', ready: '#34C759' } as const;
export type Tone = keyof typeof TONE;
