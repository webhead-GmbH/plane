/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";

/**
 * The webhead mark: Webbie, the robot, on a dark tile.
 *
 * Webbie's body is light grey, so on the page's own background it nearly disappears in the light theme. The
 * tile gives it the same contrast everywhere, and it is what the favicon and the app icons are drawn on too.
 * The drawing is the artwork from webhead.at; the floating shadow under the robot is left out, because a
 * black shadow on a dark tile is invisible and only costs detail at small sizes.
 */
const TILE = "#101010";
const BODY = "#e5e5e4";
const LIMB = "#cececd";
const EYE = "#319b80";

/**
 * The shoulder of the arm on the viewer's right, in the drawing's own units: a point inside the arm's upper
 * end, which the arm turns around when it waves.
 */
const SHOULDER = { x: 558, y: 418 };

/** Webbie without the shadow. The drawing is about 558 wide and 636 tall, from x=17 and y=0. */
function Webbie({ eyeClassName, armClassName }: { eyeClassName?: string; armClassName?: string }) {
  return (
    <>
      <path
        fill={BODY}
        d="M555.09,379.91c0,141.66-114.84,256.5-256.5,256.5S42.08,521.58,42.08,379.91,156.93,123.41,298.59,123.41s256.5,114.84,256.5,256.5"
      />
      <path
        fill={TILE}
        d="M489.75,287.11c0,69.57-87.23,125.97-194.82,125.97s-194.82-56.4-194.82-125.97,87.23-125.97,194.82-125.97,194.82,56.4,194.82,125.97"
      />
      <path
        className={eyeClassName}
        fill={EYE}
        d="M258.3,278.32c0,8.09-6.56,14.65-14.65,14.65s-14.65-6.56-14.65-14.65,6.56-14.65,14.65-14.65,14.65,6.56,14.65,14.65"
      />
      <path
        className={eyeClassName}
        fill={EYE}
        d="M366.7,278.32c0,8.09-6.56,14.65-14.65,14.65s-14.65-6.56-14.65-14.65,6.56-14.65,14.65-14.65,14.65,6.56,14.65,14.65"
      />
      <path
        fill={LIMB}
        d="M349.12,49.8c0,27.51-22.3,49.8-49.8,49.8s-49.8-22.3-49.8-49.8S271.81,0,299.32,0s49.8,22.3,49.8,49.8"
      />
      <path
        fill={LIMB}
        d="M134.61,465.08c32.36,56.05,34.17,115.59,4.04,132.98s-80.78-13.94-113.14-69.99-34.17-115.59-4.04-132.98c30.13-17.39,80.78,13.94,113.14,69.99"
      />
      {/* Moved to the shoulder and back, so a rotation of the middle group turns the arm around the shoulder. */}
      <g transform={`translate(${SHOULDER.x} ${SHOULDER.y})`}>
        <g className={armClassName}>
          <path
            transform={`translate(${-SHOULDER.x} ${-SHOULDER.y})`}
            fill={LIMB}
            d="M457.91,465.42c-32.36,56.05-34.17,115.59-4.04,132.98s80.78-13.94,113.14-69.99,34.17-115.59,4.04-132.98c-30.13-17.39-80.78,13.94-113.14,69.99"
          />
        </g>
      </g>
    </>
  );
}

// Webbie fills about two thirds of the tile, centred.
const WEBBIE_IN_TILE = "translate(19.25 17) scale(0.1037)";

export type WebheadLogoProps = React.ComponentPropsWithoutRef<"svg">;

/** The mark on its own, square. Size it with a class (`h-9 w-auto`) or with width and height. */
export function WebheadLogo({ width = "36", height = "36", className, ...props }: WebheadLogoProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="webhead"
      {...props}
    >
      <rect width="100" height="100" rx="22" fill={TILE} />
      <g transform={WEBBIE_IN_TILE}>
        <Webbie />
      </g>
    </svg>
  );
}

/**
 * The mark with "webhead" written beside it, in the current text colour, so it reads on light and dark
 * pages alike. The lettering is the logo from webhead.at.
 */
export function WebheadLockup({ width = "174", height = "40", className, ...props }: WebheadLogoProps) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 1216 280"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      preserveAspectRatio="xMinYMid meet"
      role="img"
      aria-label="webhead"
      {...props}
    >
      <rect width="280" height="280" rx="62" fill={TILE} />
      <g transform="translate(53.9 47.6) scale(0.2904)">
        <Webbie />
      </g>
      <g fill="currentColor" transform="translate(316 63.5) scale(0.9)">
        <g transform="matrix(1.42378,0,0,1.42378,23.7085,149.26)">
          <path d="M0,-61.953C-1.627,-65.912 0.718,-70.239 4.492,-71.859C5.211,-72.043 6.113,-72.222 7.013,-72.222C10.071,-72.222 12.954,-70.416 14.035,-67.36L31.863,-18.006L49.514,-67.538C50.601,-70.416 53.3,-72.215 56.718,-72.215C59.966,-72.215 62.482,-70.416 63.745,-67.538L81.576,-18.006L99.225,-67.36C100.488,-70.422 103.366,-72.222 106.43,-72.222C107.153,-72.222 108.057,-72.036 108.774,-71.859C112.74,-70.239 114.9,-65.912 113.458,-61.953L88.602,5.224C87.342,8.109 84.643,10.269 81.581,10.269C78.341,10.269 75.634,8.109 74.376,5.224L56.725,-43.94L38.897,5.224C38.001,8.109 34.933,10.269 31.876,10.269C28.82,10.269 25.935,8.286 24.854,5.224L0,-61.953Z" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,255.369,142.596)">
          <path d="M0,-52.59C12.148,-52.59 22.427,-44.048 25.185,-32.592L-25.538,-32.592C-22.773,-44.048 -12.451,-52.59 0,-52.59M24.495,-17.895L40.188,-17.895C40.759,-20.661 41.063,-23.529 41.063,-26.476C41.063,-49.172 22.696,-67.54 0,-67.54C-22.873,-67.54 -41.241,-49.172 -41.241,-26.476C-41.241,-3.426 -22.867,14.95 0,14.95C18.17,14.95 33.556,3.166 38.973,-13.359L22.43,-13.359C17.936,-5.475 9.554,-0.179 0,-0.179C-11.574,-0.179 -21.309,-7.563 -24.846,-17.895L19.255,-17.895" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,353.363,64.8954)">
          <path d="M0,28.097C0,42.684 11.887,54.394 26.297,54.394C40.522,54.394 52.232,42.684 52.232,28.097C52.232,13.693 40.522,1.983 26.297,1.983C11.887,1.983 0,13.687 0,28.097M-15.135,28.097L-15.135,-33.865C-15.135,-38.001 -11.71,-41.426 -7.39,-41.426C-3.426,-41.426 -0.006,-38.001 -0.006,-33.865L-0.006,-1.085C6.118,-8.29 15.668,-12.966 26.291,-12.966C48.985,-12.966 67.354,5.401 67.354,28.097C67.354,51.147 48.979,69.523 26.291,69.523C3.602,69.523 -15.128,51.147 -15.128,28.097L-15.135,28.097Z" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,521.959,123.352)">
          <path d="M0,-54.024C20.173,-54.024 36.56,-37.633 36.56,-17.466L36.56,20.898C36.56,25.034 33.312,28.459 29.169,28.459C25.033,28.459 21.609,24.855 21.609,20.898L21.609,-17.466C21.609,-29.531 11.704,-39.074 0,-39.074C-11.71,-39.074 -21.431,-29.531 -21.431,-17.466L-21.431,20.898C-21.431,25.034 -24.856,28.459 -28.997,28.459C-33.134,28.459 -36.558,24.855 -36.558,20.898L-36.558,-74.922C-36.558,-79.059 -33.14,-82.483 -28.997,-82.483C-24.856,-82.483 -21.431,-79.059 -21.431,-74.922L-21.431,-44.659C-16.208,-50.429 -8.463,-54.024 0,-54.024" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,651.224,142.801)">
          <path d="M0,-52.59C12.148,-52.59 22.427,-44.048 25.185,-32.593L-25.538,-32.593C-22.773,-44.048 -12.451,-52.59 0,-52.59M24.495,-17.895L40.188,-17.895C40.759,-20.661 41.063,-23.529 41.063,-26.476C41.063,-49.172 22.696,-67.54 0,-67.54C-22.873,-67.54 -41.241,-49.172 -41.241,-26.476C-41.241,-3.426 -22.867,14.95 0,14.95C18.17,14.95 33.556,3.166 38.973,-13.359L22.43,-13.359C17.936,-5.475 9.554,-0.179 0,-0.179C-11.574,-0.179 -21.309,-7.563 -24.846,-17.895L19.255,-17.895" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,783.408,67.9728)">
          <path d="M0,52.233C14.233,52.233 25.937,40.523 25.937,25.936C25.937,11.532 14.226,-0.178 0,-0.178C-14.587,-0.178 -26.297,11.526 -26.297,25.936C-26.297,40.523 -14.587,52.233 0,52.233M-41.241,25.936C-41.241,3.24 -22.873,-15.128 0,-15.121C22.696,-15.121 41.063,3.246 41.063,25.942L41.063,59.8C41.063,63.758 37.639,67.361 33.319,67.361C29.361,67.361 25.758,63.758 25.758,59.8L25.758,58.18C18.732,63.937 9.727,67.361 0,67.361C-22.873,67.361 -41.241,48.986 -41.241,25.936" />
        </g>
        <g transform="matrix(1.42378,0,0,1.42378,881.394,64.8954)">
          <path d="M0,28.097C0,42.684 11.709,54.394 25.935,54.394C40.523,54.394 52.227,42.684 52.227,28.097C52.227,13.693 40.523,1.983 25.935,1.983C11.702,1.983 0,13.687 0,28.097M-15.128,28.097C-15.128,5.401 3.239,-12.966 25.935,-12.96C36.738,-12.96 46.109,-8.284 52.227,-1.079L52.227,-33.865C52.227,-38.001 55.468,-41.426 59.794,-41.426C63.937,-41.426 67.176,-38.001 67.176,-33.865L67.176,28.097C67.176,51.147 48.809,69.523 25.935,69.523C3.246,69.523 -15.128,51.147 -15.128,28.097" />
        </g>
      </g>
    </svg>
  );
}

/**
 * The mark as a loading indicator: Webbie bobs a little and blinks, and half a second after it appears it
 * raises its arm and waves once, as the robot on webhead.at does when the menu comes back. Plain SVG and CSS, so it
 * needs no image file, stays sharp at any size and looks the same in both themes. Nothing moves for people
 * who ask their system to reduce motion.
 *
 * The arm hangs down and to the left of its shoulder; turned back by 175° it points up and out, and the wave
 * swings it between there and 150°, all inside the tile.
 */
export function WebheadSpinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="webhead">
      <style>{`
        @keyframes whs-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
        @keyframes whs-blink { 0%, 90%, 100% { transform: scaleY(1); } 94% { transform: scaleY(0.1); } }
        @keyframes whs-wave {
          0%, 100% { transform: rotate(0deg); }
          18%, 42%, 66% { transform: rotate(-175deg); }
          30%, 54% { transform: rotate(-150deg); }
        }
        .whs-bob { animation: whs-bob 1.4s ease-in-out infinite; }
        .whs-eye { transform-box: fill-box; transform-origin: center; animation: whs-blink 2.8s ease-in-out infinite; }
        .whs-arm { animation: whs-wave 2s cubic-bezier(0.4, 0, 0.2, 1) 0.5s 1 both; }
        @media (prefers-reduced-motion: reduce) { .whs-bob, .whs-eye, .whs-arm { animation: none; } }
      `}</style>
      <rect width="100" height="100" rx="22" fill={TILE} />
      <g className="whs-bob">
        <g transform={WEBBIE_IN_TILE}>
          <Webbie eyeClassName="whs-eye" armClassName="whs-arm" />
        </g>
      </g>
    </svg>
  );
}
