"use client";

import { useEffect } from "react";

/**
 * Brings the "motion" proposal to life: sections rise into view, cards lean
 * towards the pointer, the 3D hero follows the mouse and drifts as you scroll.
 * Renders nothing. With reduced motion it does nothing, so the page just shows.
 */
export function ProposalMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".pp.m3d");
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("js");

    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const card = entry.target as HTMLElement;
            card.classList.add("in");
            seen.unobserve(card);
            // Once it has slid in, a card's lean must answer at once, not after its stagger.
            window.setTimeout(() => card.style.setProperty("--d", "0ms"), 1400);
          }
        }
      },
      { threshold: 0.1 },
    );
    root.querySelectorAll("[data-reveal]").forEach((element) => seen.observe(element));

    const links = [...root.querySelectorAll<HTMLAnchorElement>(".pp-nav a[href^='#']")];
    const targets = links.map((link) => document.getElementById(link.getAttribute("href")!.slice(1)));
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        root.style.setProperty("--sy", String(window.scrollY));
        const max = document.documentElement.scrollHeight - window.innerHeight;
        root.style.setProperty("--sp", String(max > 0 ? Math.min(1, window.scrollY / max) : 0));
        // The section being read lights its link in the header.
        let current = -1;
        targets.forEach((target, at) => { if (target && target.getBoundingClientRect().top < window.innerHeight * 0.4) current = at; });
        links.forEach((link, at) => link.classList.toggle("on", at === current));
      });
    };
    onScroll();
    const onMove = (event: PointerEvent) => {
      root.style.setProperty("--mx", String((event.clientX / window.innerWidth - 0.5) * 2));
      root.style.setProperty("--my", String((event.clientY / window.innerHeight - 0.5) * 2));
      const card = (event.target as Element | null)?.closest<HTMLElement>(".pp-tilt");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--ry", `${((event.clientX - box.left) / box.width - 0.5) * 12}deg`);
      card.style.setProperty("--rx", `${-((event.clientY - box.top) / box.height - 0.5) * 12}deg`);
    };
    const onOut = (event: PointerEvent) => {
      const card = (event.target as Element | null)?.closest<HTMLElement>(".pp-tilt");
      card?.style.setProperty("--rx", "0deg");
      card?.style.setProperty("--ry", "0deg");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerout", onOut);
    return () => {
      seen.disconnect();
      window.removeEventListener("scroll", onScroll);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerout", onOut);
      root.classList.remove("js");
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
