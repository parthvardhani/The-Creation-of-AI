import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import Hand3D from "@/components/Hand3D";

export default function App() {
  const reduced = useReducedMotion() === true;
  const [touched, setTouched] = useState(false);
  const touchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (touchTimerRef.current !== null) {
        window.clearTimeout(touchTimerRef.current);
      }
    };
  }, []);

  const handleTouch = () => {
    if (touchTimerRef.current !== null) {
      window.clearTimeout(touchTimerRef.current);
    }
    setTouched(true);
    touchTimerRef.current = window.setTimeout(() => {
      setTouched(false);
      touchTimerRef.current = null;
    }, 550);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      {/* Hero Section: 3D Reaching Hands */}
      <section
        onClick={handleTouch}
        className="relative flex min-h-screen cursor-pointer flex-col items-center overflow-x-hidden px-6 pt-16 pb-24"
      >

        {/* Stage container for both 3D hands */}
        <div className="pointer-events-none absolute inset-0 z-10 overflow-x-hidden">
          {/* Left hand (human): top-left, scaled up, forearm off-screen */}
          <div
            className={`absolute top-[10%] -left-[22%] w-[66vw] aspect-[3/1] origin-left rotate-[12deg] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${touched ? "translate-x-[12%] translate-y-[6%]" : "translate-x-0 translate-y-0"
              }`}
          >
            <div className="h-full w-full scale-x-[-1]">
              <Hand3D variant="human" reduced={reduced} />
            </div>
          </div>

          {/* Right hand (robotic): bottom-right, scaled up, forearm off-screen */}
          <div
            className={`absolute -right-[22%] bottom-[4%] w-[66vw] aspect-[3/1] origin-right rotate-[12deg] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${touched ? "-translate-x-[12%] -translate-y-[6%]" : "translate-x-0 translate-y-0"
              }`}
          >
            <Hand3D variant="robotic" reduced={reduced} />
          </div>
        </div>

        <div className="relative z-20 mx-auto max-w-2xl text-center">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
            The Creation of AI
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl">
            Human &amp; Machine
          </h1>
          <p className="mt-3 font-mono text-sm leading-relaxed text-zinc-600">
            A contemporary reinterpretation of Michelangelo&apos;s{" "}
            <em>The Creation of Adam</em>, exploring human creativity in the age
            of AI.
          </p>
        </div>

      </section>
    </div>
  );
}
