import { useLayoutEffect, useRef } from 'react';
import { borrowNativeContent } from '../../lib/desktop-v2/native-content';

export default function NativeWorkspace({ kind }: { kind: string }) {
 const target = useRef<HTMLDivElement>(null);
 useLayoutEffect(() => {
  if (target.current) return borrowNativeContent(target.current, kind);
 }, [kind]);
 return <div ref={target} className={`dv2-native dv2-native-${kind}`} />;
}
