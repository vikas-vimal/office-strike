/** The yaw a prone player lies along, or undefined for an upright one. */
export const lyingYaw = (p: { prone?: boolean; yaw: number }): number | undefined => (p.prone ? p.yaw : undefined);
