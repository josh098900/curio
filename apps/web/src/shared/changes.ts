/** When someone last changed what activities say, in this page's memory, which a reload empties. */
let changedAt = 0;

/** Called once they've joined, left, changed or cancelled one. */
export function rememberChange() {
  changedAt = Date.now();
}

/** Whether an answer from then still holds: the browser's Back can bring back an older page. */
export const isUpToDate = (searchedAt: number) => searchedAt >= changedAt;
