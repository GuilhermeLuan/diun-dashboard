/** The machine the runner's own Docker socket belongs to; every row from before hosts existed is its. */
export const LOCAL_HOST = "init01";

export type HostState = { name: string; reachable: boolean; checkedAt: Date };
