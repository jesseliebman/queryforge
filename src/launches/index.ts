import type { Kit } from "../core/types";
import { game } from "./game";
import { pilot } from "./pilot";

/** The first one is what an address with no launch in it means. */
export const KITS: Kit[] = [game, pilot];
