// Twenty joins at once on the local stack (`pnpm test:load:join`, which needs k6 installed): makes
// the people and the activity, has k6 send the joins through the Data API, then counts who's going.
import assert from "node:assert/strict";
import { createUser, database, deleteUser } from "./stack.ts";

const sql = database();

Deno.test("NF-CON-01 twenty people join an activity with five places at once, and five get in", async () => {
  const activity = crypto.randomUUID();
  const people: { id: string; token: string }[] = [];
  try {
    for (let made = 0; made < 20; made++) people.push(await createUser(sql));
    await sql`
      update public.profiles set verification_status = 'verified', is_over_18 = true
      where id in ${sql(people.map(({ id }) => id))}
    `;
    await sql`
      insert into public.activities (id, host_id, title, category, starts_at, ends_at, timezone,
                                     area_label, approx_location, max_participants)
      select ${activity}, id, 'Twenty at once', 'food', now() + interval '1 day',
        now() + interval '25 hours', 'Europe/Lisbon', 'Baixa', 'SRID=4326;POINT(-9.1366 38.7105)', 5
      from auth.users where email = 'vic@curio.test'
    `;

    const k6 = await new Deno.Command("k6", {
      args: ["run", "--quiet", "../../tests/load/join.js"],
      env: {
        ACTIVITY_ID: activity,
        TOKENS: JSON.stringify(people.map(({ token }) => token)),
        // k6 talks to nothing but the stack: no usage report, and no extensions downloaded.
        K6_NO_USAGE_REPORT: "true",
        K6_AUTO_EXTENSION_RESOLUTION: "false",
      },
    }).spawn().status;
    assert(k6.success, "k6 didn't get five joins and fifteen FULL");

    const [{ going }] = await sql`
      select count(*)::integer as going from public.activity_participants
      where activity_id = ${activity} and status = 'joined'
    `;
    assert.equal(going, 5);
  } finally {
    await sql`delete from public.activities where id = ${activity}`;
    await sql`delete from private.outbox_events where payload ->> 'activity_id' = ${activity}`;
    for (const { id } of people) await deleteUser(id);
  }
});

Deno.test({
  name: "close the database connection",
  fn: () => sql.end(),
  sanitizeResources: false,
});
