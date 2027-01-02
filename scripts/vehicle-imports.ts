/** How each downloaded vehicle becomes a game model. Sources and credits: public/assets/LICENSES.md. */
export interface VehicleImport {
  /** metres along x once turned */
  length: number;
  /** degrees about the up axis that bring the long side onto x */
  yaw?: number;
  /** metres to push into the ground, to hide the uneven base of a scan */
  sink?: number;
  triangles?: number;
  /** longest texture side, in pixels */
  texture?: number;
}

export const VEHICLE_IMPORTS: Record<string, VehicleImport> = {
  'wreck-police': { length: 6.5, yaw: 90 },
  'wreck-burnt': { length: 5.6, yaw: 0 },
  'wreck-derby': { length: 5.2 },
  'truck-ural': { length: 7.2, yaw: 90 },
  'truck-kamaz': { length: 7, yaw: 90 },
  'truck-army': { length: 6.7, yaw: 90 },
  'truck-dump': { length: 8 },
  'truck-dumper': { length: 4.4 },
  'truck-box': { length: 5.8 },
  trailer: { length: 10, yaw: 90, triangles: 14000 },
  pickup: { length: 5.1 },
  'sedan-grey': { length: 5 },
  'coupe-red': { length: 5 },
  'van-zuk': { length: 4.4, yaw: 90 },
  'van-black': { length: 4.9 },
};
