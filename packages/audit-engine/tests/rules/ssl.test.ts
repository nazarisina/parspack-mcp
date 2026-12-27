import { describe } from "vitest";
import { casesFor } from "./cases.js";
import { runCases } from "./run-cases.js";

describe("SSL rules", () => runCases(casesFor("SSL-")));
