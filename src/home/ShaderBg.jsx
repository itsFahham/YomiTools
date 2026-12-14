import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react'

// Warm washi-and-vermilion water plane behind the start-page hero.
export default function ShaderBg({ dark }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <ShaderGradientCanvas style={{ position: 'absolute', inset: 0 }} pixelDensity={1} fov={45} pointerEvents="none">
      <ShaderGradient
        animate={still ? 'off' : 'on'}
        type="waterPlane"
        uSpeed={0.12}
        uStrength={2.2}
        uDensity={1.2}
        uFrequency={5.5}
        uAmplitude={0}
        positionX={0}
        positionY={0}
        positionZ={0}
        rotationX={50}
        rotationY={0}
        rotationZ={-60}
        color1={dark ? '#3a160a' : '#d9521c'}
        color2={dark ? '#c2410c' : '#f2a46e'}
        color3={dark ? '#0d0b09' : '#7a2306'}
        cDistance={3.4}
        cPolarAngle={80}
        cAzimuthAngle={180}
        lightType="3d"
        brightness={dark ? 0.9 : 1.05}
        envPreset="city"
        grain="on"
        reflection={0.1}
      />
    </ShaderGradientCanvas>
  )
}
