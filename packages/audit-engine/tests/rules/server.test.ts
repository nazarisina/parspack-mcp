import { describe } from "vitest";
import { casesFor } from "./cases.js";
import { runCases } from "./run-cases.js";

describe("Cloud Server rules", () => runCases(casesFor("SRV-")));
