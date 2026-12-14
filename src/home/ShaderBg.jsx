import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react'

// Bright vermilion, sun-yellow and pink water plane behind the start-page hero.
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
        color1="#ff5420"
        color2="#ffd21f"
        color3="#ff7ac8"
        cDistance={3.4}
        cPolarAngle={80}
        cAzimuthAngle={180}
        lightType="3d"
        brightness={dark ? 1.05 : 1.15}
        envPreset="city"
        grain="off"
        reflection={0.1}
      />
    </ShaderGradientCanvas>
  )
}
