/** A room code opens the room to whoever holds it, so it never leaves in analytics. */
const CODE_IN_ADDRESS = /\/(r|rooms)\/[A-Za-z2-9]{6}(?![A-Za-z0-9])/g;

const hide = (text: string) => text.replace(CODE_IN_ADDRESS, '/$1/:code');

/** A copy of `value` with the room code hidden in every text and key; dates and other objects pass through. */
export function hideRoomCodes<T>(value: T): T {
  if (typeof value === 'string') return hide(value) as T;
  if (Array.isArray(value)) return value.map(hideRoomCodes) as T;
  if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [hide(key), hideRoomCodes(entry)])) as T;
}
