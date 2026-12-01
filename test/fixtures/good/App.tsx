import { LiquidGlassView, isLiquidGlassSupported } from "@callstack/liquid-glass";
export const Card = () => <LiquidGlassView style={!isLiquidGlassSupported && { backgroundColor: "rgba(255,255,255,.8)" }} />;
