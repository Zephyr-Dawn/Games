import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TRACK_PRESETS } from '../src/track/TrackPresets';
import { TrackSpline } from '../src/track/TrackSpline';

describe('TrackSpline', () => {
  for (const def of TRACK_PRESETS) {
    describe(def.id, () => {
      const spline = new TrackSpline(def);

      it('builds a closed continuous loop at s=0 seam', () => {
        const f0 = spline.sampleAt(0);
        const fEnd = spline.sampleAt(spline.totalLength - 1e-4);
        expect(f0.position.distanceTo(fEnd.position)).toBeLessThan(0.05);
        expect(f0.tangent.dot(fEnd.tangent)).toBeGreaterThan(0.999);
        expect(spline.totalLength).toBeGreaterThan(1500);
      });

      it('produces orthonormal right-handed basis frames everywhere', () => {
        const mat = new THREE.Matrix4();
        for (let i = 0; i < spline.lutSize; i += 25) {
          const f = spline.samples[i];
          expect(f.tangent.length()).toBeCloseTo(1, 4);
          expect(f.right.length()).toBeCloseTo(1, 4);
          expect(f.up.length()).toBeCloseTo(1, 4);
          expect(Math.abs(f.tangent.dot(f.right))).toBeLessThan(1e-3);
          expect(Math.abs(f.right.dot(f.up))).toBeLessThan(1e-3);
          expect(Math.abs(f.up.dot(f.tangent))).toBeLessThan(1e-3);

          // Basis (right, up, -tangent) must have determinant +1
          mat.makeBasis(f.right, f.up, f.tangent.clone().negate());
          expect(mat.determinant()).toBeCloseTo(1, 4);
        }
      });

      it('computes signedDeltaS correctly across loop seam', () => {
        const L = spline.totalLength;
        expect(spline.signedDeltaS(L - 10, 15)).toBeCloseTo(25, 4);
        expect(spline.signedDeltaS(15, L - 10)).toBeCloseTo(-25, 4);
      });

      it('maintains safe minimum curve radius relative to road halfWidth', () => {
        let maxRatio = 0;
        for (const f of spline.samples) {
          maxRatio = Math.max(maxRatio, Math.abs(f.curvature) * f.halfWidth);
        }
        expect(maxRatio).toBeLessThan(0.65);
      });

      it('includes both street and maglev zones', () => {
        const zones = new Set(spline.samples.map((s) => s.zone));
        expect(zones.has('street')).toBe(true);
        expect(zones.has('maglev')).toBe(true);
      });
    });
  }
});
