/** The part of the Standard Schema interface (implemented by zod) that server functions use to check input. */
interface StandardSchemaV1 { '~standard': { validate: (value: unknown) => { value?: unknown; issues?: readonly unknown[] } | Promise<{ value?: unknown; issues?: readonly unknown[] }> } }

/**
 * A stand-in for TanStack Start's `createServerFn` for tests. It records what each server function is built with
 * (method, middleware, validator, handler) so tests can check them, and calling it runs the validator the way the
 * real server does (a failed check throws an Error whose message is the JSON list of issues) before an optional stub.
 * Use with: vi.mock('@tanstack/react-start', async original => withRecordedServerFns(await original())).
 */
export interface RecordedServerFn {
  (options?: { data?: unknown }): Promise<unknown>;
  method: string;
  middleware: unknown[];
  validator: StandardSchemaV1 | undefined;
  handler: (context: { data: unknown; context: unknown }) => unknown;
  /** What the "server" answers once the input passes its check; undefined when not set. */
  stub?: (data: unknown) => unknown;
}

interface Built { method: string; middleware: unknown[]; validator: StandardSchemaV1 | undefined }

export async function runValidator(validator: StandardSchemaV1 | undefined, input: unknown) {
  if (!validator) return input;
  const result = await validator['~standard'].validate(input);
  if (result.issues) throw new Error(JSON.stringify(result.issues, undefined, 2));
  return result.value;
}

function builder(state: Built) {
  const setValidator = (validator: StandardSchemaV1) => builder({ ...state, validator });
  return {
    middleware: (middleware: unknown[]) => builder({ ...state, middleware: [...state.middleware, ...middleware] }),
    validator: setValidator,
    inputValidator: setValidator,
    handler(handler: RecordedServerFn['handler']) {
      const fn = (async (options?: { data?: unknown }) => {
        const data = await runValidator(fn.validator, options?.data);
        return fn.stub?.(data);
      }) as RecordedServerFn;
      return Object.assign(fn, state, { handler });
    },
  };
}

export function recordingCreateServerFn(options?: { method?: string }) {
  return builder({ method: options?.method ?? 'GET', middleware: [], validator: undefined });
}

export const recorded = (fn: unknown) => fn as RecordedServerFn;

export function withRecordedServerFns<T extends object>(original: T) {
  return { ...original, createServerFn: recordingCreateServerFn, useServerFn: (fn: unknown) => fn };
}
