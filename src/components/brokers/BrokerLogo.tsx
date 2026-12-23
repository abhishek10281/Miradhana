import { brokerDefinition, type BrokerId } from "@/lib/brokers";

/**
 * Broker logos for Settings → Brokers, so each row shows which broker its
 * Connect signs you in to.
 *
 * Sources: Zerodha's mark from Simple Icons (simple-icons.org, a CC0
 * collection, in Zerodha's blue); Groww's symbol from the logo groww.in serves
 * (the two symbol shapes, without the word); Angel One's and INDmoney's from
 * the icons their own websites serve (angelone.in, indmoney.com). The CAS
 * statement and your own holdings get a plain document and list icon.
 *
 * Broker names and logos are trademarks of their owners, shown only to say
 * which broker a row connects to. They are not covered by Miradhana's MIT
 * licence (see README, "More").
 */

/** A logo drawn as SVG paths: a path without a fill takes the broker's colour. */
interface VectorLogo {
  kind: "vector";
  viewBox: string;
  paths: { shape: string; fill?: string }[];
}

/** A logo as the small PNG the broker's site serves; `fills` when it is a square tile of its own. */
interface PictureLogo {
  kind: "picture";
  source: string;
  fills: boolean;
}

const LOGOS: Partial<Record<BrokerId, VectorLogo | PictureLogo>> = {
  zerodha: {
    kind: "vector",
    viewBox: "0 0 24 24",
    paths: [
      {
        shape: "M20.378 5.835A27.267 27.267 0 0124 12.169V0H13.666c2.486 1.343 4.763 3.308 6.712 5.835zM5.48 1.297c-1.914 0-3.755.409-5.48 1.166V24h22.944C22.766 11.44 15 1.297 5.48 1.297z",
        fill: "#387ed1",
      },
    ],
  },
  groww: {
    kind: "vector",
    viewBox: "-0.58 4.92 40 40",
    paths: [
      {
        shape: "M23.8946 44.3924C34.3365 41.9238 40.8029 31.4454 38.3379 20.9887C35.8728 10.5319 25.4092 4.05626 14.9674 6.52484C4.52551 8.99343 -1.94098 19.4719 0.524099 29.9286C2.98918 40.3853 13.4527 46.861 23.8946 44.3924Z",
        fill: "#5367ff",
      },
      {
        shape: "M38.3377 20.9891C37.9862 19.4941 37.4698 18.0816 36.8144 16.7604L36.8101 16.7647L24.5758 28.0906C23.812 28.799 22.675 28.9207 21.7766 28.3949L16.5774 25.3439C15.7354 24.8528 14.6808 24.9267 13.917 25.5308C10.6968 28.0819 2.45091 34.6141 2.33373 34.7097C6.40024 42.2633 15.1539 46.4616 23.8945 44.3928C34.3363 41.9243 40.8028 31.4458 38.3377 20.9891Z",
        fill: "#00f3bb",
      },
    ],
  },
  indmoney: {
    kind: "picture",
    source: "data:image/png;base64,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",
    fills: true,
  },
  angelone: {
    kind: "picture",
    source: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgBAMAAAAQtmoLAAAAMFBMVEUuUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf8uUf+rC0SwAAAAEHRSTlMAESIzRFVmd4iZqrvM3e7/dpUBFQAAA3hJREFUeNqVl79u01AUh13nv5NIGWBBwupaIaUZ2F0JBrZ0ZCLwBOYNUgkGmJIKIdEpfYP2DdKFDSmtBHPUvECkJrSlLVwS+35pnd7G594lTnt/18455/udY8cxrTfrjt0adO3259XETuCraztBR6ktm/3uWKkjG0FJKXVuIwhmgr81C0F/JlA78v3Z+X41kgsqkeCPXBBGAtWQ7l8bx4JDqaAY71dTqaCuBTdSQUsL1Fuh4CmCE3Ft63UhpkcL/kmxa3ILKXZlBFLsMgjE2PVQbFmmTowdxSHGjvKTYxdyi/dWCM3WqRWkNtj1UTQsjEaE3atP8dpQQuzI8buxELs68e9wi21Rjs9nhi/DTuf4SI5dm+cYgl1N4AA3d72jK3CA6V3szlKeaaiztcDuSmBjUT0cCLGrcKYUuyxPvcDud2qhdu2wC4i8FDvvYtmUU7Bz94XYZTQKH1x98XGBndmUC/q/lzkO3kSwby5UXW4j7H7ipWAXEhNdd103Bbsq5VymnaRgl8NO4/BcOrfYHa9oVce40ml6t2ty94D8pmBX5vd5VNACu50HW9WUEe7cEWB3gDV29O9Mw24T8/WJ5MFqUy5xUoFcpWDnjif42dQRYdfBhMLD5W5nFjyhkL311d3u0ct4rXNRex5/vqiasSNB+xy4S4qBY15ahplqm6hs9aHTjF2BYaRAngIeJDBip2mbEpWJ4/FTPfMs1OKQUFu8S5W65lmoQv6rzG49hhMzdln8J0dEfGh6ALs+8/xAx7zAoQXzLNSEkqbO6vzn3yxazH3sPP5Q5iLEj8zYZSA9w72r0LSYhUZLQ8MJ2B3jOg1nBXZ1ZvOA+A2ubsk1YFek4ksYY3NyS65hFlr7BXY/cZ2uI8Ou9vCQGX39vBetb5n4c+9rVl98yeuL3TDxCsKXx/SREpklnmdJ7EKI0n1kRFs4osl1k9hVELfIZ5vq7NMoEq8gOVCpUDE+bSfg2CR2A93us7SCPI3N48GT2DWp3T4z3lBnycWRktiVoSMgci3qoEej6NydhTKg4tFQKlRaHW78hCn39D6X7GdpIUXITGJXB5Uett7Xs+G8KLbvY1ekDn3mtYCXvjaNIoHd7JyGLstrgL3EQ6eOAbv2FWU5AdhTptLDpVko2urTJEMQ6PFqPGwsYReVeB4/KGHRG0DxGiie/YjX9//X6rsQNvNxXQAAAABJRU5ErkJggg==",
    fills: false,
  },
  cas: {
    kind: "vector",
    viewBox: "0 0 24 24",
    paths: [{ shape: "M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V9h5.5zM8 12.5h8V14H8zm0 3.5h8v1.5H8z" }],
  },
  manual: {
    kind: "vector",
    viewBox: "0 0 24 24",
    paths: [{ shape: "M4 5h2.5v2.5H4zm5 0.25h11v2H9zM4 10.75h2.5v2.5H4zm5 0.25h11v2H9zM4 16.5h2.5V19H4zm5 0.25h11v2H9z" }],
  },
};

/**
 * A broker's logo tile: its own logo in its own colours, or (for the CAS
 * statement, your holdings and anything without one) an icon or first letter
 * in the broker's colour. Decorative, because the broker's name always sits
 * beside it.
 */
export function BrokerLogo({ broker }: { broker: BrokerId }) {
  const logo = LOGOS[broker];
  const brand = logo !== undefined && (logo.kind === "picture" || logo.paths.some((path) => path.fill));
  const fills = logo?.kind === "picture" && logo.fills;
  return (
    <span className={`broker-logo broker-${broker}${brand ? " has-logo" : ""}${fills ? " logo-fills" : ""}`} aria-hidden="true">
      {logo?.kind === "vector" && (
        <svg viewBox={logo.viewBox} focusable="false">
          {logo.paths.map((path) => (
            <path key={path.shape.slice(0, 24)} d={path.shape} fill={path.fill} fillRule="evenodd" />
          ))}
        </svg>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- a few-KB inline logo; next/image adds nothing here */}
      {logo?.kind === "picture" && <img src={logo.source} alt="" />}
      {!logo && brokerDefinition(broker).label.charAt(0)}
    </span>
  );
}
