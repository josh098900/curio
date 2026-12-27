// Whether someone has agreed to what Mapbox keeps in this browser, which Curio doesn't need to work,
// so it's asked for before the first map opens (NFR-PRI-02). The answer is kept only once it's yes.
const KEY = "curio-map-storage";

export const hasAgreed = () => localStorage.getItem(KEY) === "agreed";

export const agree = () => localStorage.setItem(KEY, "agreed");
