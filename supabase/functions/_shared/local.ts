// Whether a function runs on the local stack. Its functions reach Supabase through these hosts; a
// hosted project's never do, and hosted projects don't let a secret replace SUPABASE_URL.
const LOCAL_HOSTS = new Set(["kong", "localhost", "127.0.0.1"]);

export function isLocalStack(
  settings: { get(name: string): string | undefined },
): boolean {
  return LOCAL_HOSTS.has(
    URL.parse(settings.get("SUPABASE_URL") ?? "")?.hostname ?? "",
  );
}
