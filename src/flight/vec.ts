export type Vec3 = readonly [number, number, number]
/** Unit quaternion, x y z w. */
export type Quat = readonly [number, number, number, number]
/** Row-major 3×3 matrix. */
export type Mat3 = readonly [Vec3, Vec3, Vec3]

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2])

export const mulMat = (m: Mat3, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)]

export function invert(m: Mat3): Mat3 {
  const [a, b, c] = m
  const x = cross(b, c)
  const y = cross(c, a)
  const z = cross(a, b)
  const k = 1 / dot(a, x)
  return [
    [x[0] * k, y[0] * k, z[0] * k],
    [x[1] * k, y[1] * k, z[1] * k],
    [x[2] * k, y[2] * k, z[2] * k],
  ]
}

export function mulQuat(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

export function axisAngle(axis: Vec3, angle: number): Quat {
  const s = Math.sin(angle / 2)
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

export function normalizeQuat(q: Quat): Quat {
  const k = 1 / Math.hypot(...q)
  return [q[0] * k, q[1] * k, q[2] * k, q[3] * k]
}

export function rotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]]
  const t = scale(cross(u, v), 2)
  return add(add(v, scale(t, q[3])), cross(u, t))
}

export const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
