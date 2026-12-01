import { COUNTRY_CODES, LANGUAGE_CODES } from "@curio/contracts";

// Countries and languages by name, from the runtime's own ISO names (Intl.DisplayNames), so no
// list of names ships. Server code only: a browser's names can differ, so pages pass these down
// rather than letting a form work them out again as it hydrates.

export type Named = { code: string; name: string };

const regions = new Intl.DisplayNames(["en-GB"], { type: "region" });
const languages = new Intl.DisplayNames(["en-GB"], { type: "language" });

export const countryName = (code: string) => regions.of(code) ?? code;
export const languageName = (code: string) => languages.of(code) ?? code;

function byName(codes: readonly string[], name: (code: string) => string) {
  return codes
    .map((code) => ({ code, name: name(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
}

export const countries = (): Named[] => byName(COUNTRY_CODES, countryName);
export const languageList = (): Named[] => byName(LANGUAGE_CODES, languageName);
