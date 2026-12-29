import type { HostelApplication, HostelDetails } from "@curio/contracts";
import { NOW } from "./fake-supabase";

/** What someone fills in to register a hostel, as apply_hostel takes it. */
export const alfamaDetails: HostelDetails = {
  name: "Alfama Rest",
  address: "Rua do Teste 7",
  city: "Lisbon",
  country: "PT",
  location: { lat: 38.7114, lng: -9.13 },
  timezone: "Europe/Lisbon",
  website: "https://alfama-rest.example",
  contact_email: "desk@alfama-rest.example",
  contact_phone: "+351 21 000 0000",
  applicant_role: "Manager",
};

/** The application it makes, sent just now. */
export const alfamaRest: HostelApplication = {
  ...alfamaDetails,
  status: "pending",
  created_at: NOW.toISOString(),
};
