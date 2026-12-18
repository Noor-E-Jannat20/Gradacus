import { describe,it,expect } from 'vitest';
import '../scenario-core.js';
const core=globalThis.GradacusScenarioCore;
describe('Cycle 12 scenario calculations',()=>{
 it('adds multiple hypothetical courses using weighted quality points',()=>{const r=core.calculate({base:{qualityPoints:180,attemptedCredits:60},rows:[{code:'A',credits:3,point:4},{code:'B',credits:1.5,point:3.7}]});expect(r.ok).toBe(true);expect(r.cgpa).toBeCloseTo(3.062790697674419);expect(r.hypothetical).toBe(true);});
 it('does not calculate with missing or invalid course information',()=>{expect(core.calculate({base:{qualityPoints:10,attemptedCredits:3},rows:[{code:'A',credits:0,point:4}]}).reason).toBe('incomplete-input');});
 it('rejects duplicate course rows to prevent accidental double counting',()=>{expect(core.calculate({base:{qualityPoints:10,attemptedCredits:3},rows:[{code:'A',credits:3,point:4},{code:'a',credits:3,point:3}]}).reason).toBe('duplicate-course');});
 it('handles an empty academic record honestly',()=>{expect(core.calculate({base:{qualityPoints:0,attemptedCredits:0},rows:[]}).reason).toBe('no-graded-credits');});
 it('compares planned credit loads without changing the plan',()=>{expect(core.compareCreditLoads([{credits:3},{credits:1.5},{credits:null}])).toEqual({courses:2,credits:4.5,missing:1});});
});
