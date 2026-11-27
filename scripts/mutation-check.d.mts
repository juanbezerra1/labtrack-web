export interface Mutation {
  /** What goes wrong, in a few words. */
  name: string;
  /** The file that is broken, from the root of the project. */
  file: string;
  /** The text to break; it must be in the file exactly once. */
  before: string;
  after: string;
  /** The test files that must notice it; it is enough that one of them fails. */
  tests: string[];
}

export const MUTATIONS: Mutation[];

/** What is wrong with a list of mutations; empty when it is sound. */
export function problemsWithTheList(root?: string, mutations?: readonly Mutation[]): string[];

/** Returns the exit code: 0 when every mutation was noticed, 1 when one was not, 2 when it could not start. */
export function main(argv: string[], mutations?: readonly Mutation[]): number;
