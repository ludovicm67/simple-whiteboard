export const throttle = <T extends (...args: any[]) => void>(
  func: T,
  limit: number
): T => {
  let lastFunc: ReturnType<typeof setTimeout>;
  let lastRan: number | null = null;

  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    const context = this;

    if (lastRan === null) {
      func.apply(context, args);
      lastRan = Date.now();
    } else {
      clearTimeout(lastFunc);
      lastFunc = setTimeout(() => {
        if (Date.now() - (lastRan as number) >= limit) {
          func.apply(context, args);
          lastRan = Date.now();
        }
      }, limit - (Date.now() - (lastRan as number)));
    }
  } as T;
};

/**
 * A date as it reads on the user's clock, for a file name:
 * `2026-12-13T14-05-09` (no colons, which some systems refuse in names).
 *
 * @param date The date.
 * @returns The local date and time.
 */
export const fileStamp = (date: Date): string =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 19)
    .replace(/:/g, "-");
