import { setAdapter } from "./model";
import { fixtureAdapter } from "./fixtures";
if (process.env.RZ_FIXTURES === "1" && process.env.NODE_ENV !== "production") setAdapter(fixtureAdapter);
export {};
