/** A value that has to be there: `expect(x).toBeDefined()` does not tell the type checker. */
export function defined<T>(value: T | null | undefined, what = "the value"): T {
  if (value === null || value === undefined) throw new Error(`expected ${what} to be there`);
  return value;
}

/** The item at an index, or a failure that says so: `noUncheckedIndexedAccess` makes plain indexing optional. */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no item at index ${index}; there are ${items.length}`);
  return item;
}
