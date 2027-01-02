"use client";

import * as React from "react";
import { scaleLinear, scaleTime, type ScaleLinear, type ScaleTime } from "d3-scale";

export interface TimelineDimensions {
  width: number;
  /** Total SVG viewBox height — includes the chart area plus reserved policy-lane space below. */
  height: number;
  /** Height of just the PMI chart area. The policy lane sits between chartHeight and height. */
  chartHeight: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
}

export interface TimelineContextValue {
  /** d3 time scale mapping date → x pixel inside the chart inner area. */
  xScale: ScaleTime<number, number>;
  /** d3 linear scale mapping PMI value → y pixel. */
  yScale: ScaleLinear<number, number>;
  dims: TimelineDimensions;
}

export interface TimelineHoverValue {
  /** First-of-month ISO of the currently hovered month, or null. */
  hoveredDate: string | null;
  setHoveredDate: (iso: string | null) => void;
}

// Two contexts, because they change at different rates. The scales change only
// when the data or the size does; the hovered month changes on every pointer
// move. When they shared one context, each month the pointer crossed
// re-rendered every layer of the chart and rebuilt its ~940-point paths.
export const TimelineContext = React.createContext<TimelineContextValue | null>(null);
const TimelineHoverContext = React.createContext<TimelineHoverValue | null>(null);

/** Scales and dimensions. Stable while the pointer moves. */
export function useTimeline(): TimelineContextValue {
  const ctx = React.useContext(TimelineContext);
  if (!ctx) {
    throw new Error("useTimeline must be used inside a <TimelineProvider />");
  }
  return ctx;
}

/** The hovered month. Only the crosshair and the tooltip should read this. */
export function useTimelineHover(): TimelineHoverValue {
  const ctx = React.useContext(TimelineHoverContext);
  if (!ctx) {
    throw new Error("useTimelineHover must be used inside a <TimelineProvider />");
  }
  return ctx;
}

export interface TimelineProviderProps {
  children: React.ReactNode;
  /** Date range of the chart. */
  domainStart: Date;
  domainEnd: Date;
  /** PMI value range. Default 28-72 — covers all observed historical values. */
  yDomain?: [number, number];
  dims: TimelineDimensions;
}

// Hoisted: a default written inline in the parameter list is a new array on
// every render, which rebuilt the y scale, and so the context value, each time.
const DEFAULT_Y_DOMAIN: [number, number] = [28, 72];

export function TimelineProvider({
  children,
  domainStart,
  domainEnd,
  yDomain = DEFAULT_Y_DOMAIN,
  dims,
}: TimelineProviderProps) {
  const [hoveredDate, setHoveredDate] = React.useState<string | null>(null);

  const xScale = React.useMemo(
    () =>
      scaleTime()
        .domain([domainStart, domainEnd])
        .range([dims.marginLeft, dims.width - dims.marginRight]),
    [domainStart, domainEnd, dims.marginLeft, dims.width, dims.marginRight],
  );

  const yScale = React.useMemo(
    () =>
      scaleLinear()
        .domain(yDomain)
        .range([dims.chartHeight - dims.marginBottom, dims.marginTop]),
    [yDomain, dims.chartHeight, dims.marginBottom, dims.marginTop],
  );

  const value = React.useMemo<TimelineContextValue>(
    () => ({ xScale, yScale, dims }),
    [xScale, yScale, dims],
  );
  const hover = React.useMemo<TimelineHoverValue>(
    () => ({ hoveredDate, setHoveredDate }),
    [hoveredDate],
  );

  return (
    <TimelineContext.Provider value={value}>
      <TimelineHoverContext.Provider value={hover}>{children}</TimelineHoverContext.Provider>
    </TimelineContext.Provider>
  );
}
