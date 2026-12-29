// NF-CON-01: twenty people press Join at the same moment on an activity with five places. Exactly
// five join and the other fifteen are told it's full. `pnpm test:load:join` makes the people and the
// activity on the local stack, then runs this with their tokens.
import http from "k6/http";
import { Counter } from "k6/metrics";

const tokens = JSON.parse(__ENV.TOKENS);
const joined = new Counter("joined");
const full = new Counter("full");

export const options = {
  scenarios: {
    joins: { executor: "per-vu-iterations", vus: tokens.length, iterations: 1 },
  },
  thresholds: { joined: ["count==5"], full: ["count==15"] },
};

export default function () {
  const response = http.post(
    `${__ENV.API_URL}/rest/v1/rpc/join_activity`,
    JSON.stringify({ activity_id: __ENV.ACTIVITY_ID }),
    {
      headers: {
        apikey: __ENV.PUBLISHABLE_KEY,
        authorization: `Bearer ${tokens[__VU - 1]}`,
        "content-type": "application/json",
      },
    },
  );
  if (response.status === 204) joined.add(1);
  else if (response.json("message") === "FULL") full.add(1);
  else console.error(`${response.status}: ${response.body}`);
}
