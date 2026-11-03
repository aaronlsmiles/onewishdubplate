// The lines the room shows, by code (sub-plan D3). Plain data: the handlers (wish.ts) send them, the page (page.ts) and the e2e read them.
/** The lines the page shows, by code. The page renders `message` as it comes. */
export const MESSAGES = {
  unauthorised: 'This room is for invitees.',
  closed: 'The room is closed for now.',
  bad_request: 'That request could not be read.',
  wish_length: 'Write a wish of 1 to 400 characters.',
  field_length: 'Who pays and for how long take up to 120 characters each.',
  banned: "That wish can't be made here.",
  mixed_script: 'A word in this wish mixes Latin letters with Cyrillic or Greek ones. Write each word in one alphabet.',
  room_day: 'The room has heard all the wishes it can today. Come back tomorrow.',
  declined: "The witness would not read this wish. It counts as one of today's wishes.",
  unclear: "The witness could not give this wish a clear reading. It counts as one of today's wishes.",
  cut_off: "The witness was cut off before the reading was done. It counts as one of today's wishes.",
  unreachable: 'The witness could not be reached. This try did not count against your day.',
  not_found: 'There is no such reading.',
  taken: 'This reading has already been taken.',
  left: 'This reading was left, so it can no longer be taken.',
  gone: 'This reading can no longer be taken.',
  gone_refunded: "This reading can no longer be taken. It doesn't count against your day.",
  take_broke: "Something went wrong before the drafts could start. This reading doesn't count against your day.",
  stale: "Another visitor's wish landed first, so this reading no longer fits the world. It doesn't count against your day.",
  budget_day: "The room has spent today's budget. Come back tomorrow.",
  budget_month: "The room has spent this month's budget. Come back next month.",
  budget_day_refunded: "The room spent today's budget before this reading could be taken. It doesn't count against your day. Come back tomorrow.",
  budget_month_refunded: "The room spent this month's budget before this reading could be taken. It doesn't count against your day. Come back next month.",
} as const;
export type ErrorCode = keyof typeof MESSAGES | 'visitor_day';

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** The visitor's own day, worded for their cap: "today's two wishes" at the default, "today's wish" at 1 (staging). */
export function visitorDayLine(cap: number): string {
  const wishes = cap === 1 ? "today's wish" : `today's ${WORDS[cap] ?? cap} wishes`;
  return `You have made ${wishes}. Come back tomorrow.`;
}

