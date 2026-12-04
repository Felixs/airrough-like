/** Helpers shared by the simulation's tests. */
import { stepSimulation, type Simulation } from './simulation';

/** Steps the simulation until its clock reaches `minute`. */
export const runUntil = (sim: Simulation, minute: number) => {
  let s = sim;
  while (s.clock.minute < minute) s = stepSimulation(s);
  return s;
};
