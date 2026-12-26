import { brokerDefinition, type BrokerId } from "@/lib/brokers";

/**
 * Broker logos for Settings → Brokers, so each row shows which broker its
 * Connect signs you in to.
 *
 * Sources: Zerodha's mark from Simple Icons (simple-icons.org, a CC0
 * collection, in Zerodha's blue); Groww's symbol from the logo groww.in serves
 * (the two symbol shapes, without the word); Angel One's, INDmoney's,
 * Upstox's, FYERS' and Dhan's from the icons their own websites serve
 * (angelone.in, indmoney.com, upstox.com, fyers.in, dhan.co). The CAS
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
  upstox: {
    kind: "picture",
    source: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAMAAADVRocKAAAAYFBMVEX////+/////v/+/v/+/v7+/f79/f79/P359/vt6PPZzuS8qNCmjMGWd7WKaK5ySJxhM5BdLI1cLI1cLIxcK4xbKoxaKotbKYtaKYxaKYtYJopWJIhTIYZSHoVQHIROGYIyJlJAAAAEDElEQVR42u2Y65KrKBCAWQURVECFnBMEfP+33G7MyWhuY2Y3VVu19o+YcYCPbvpGyPnDQg7AATgAB+AAHIADcAAOwAE4AJ8EuCzP3uHTnvDbyY4DinVvAvyE8uidX31xwznEhBInO74FMBrEnO7faXP94gefnO7apmlapUM8292A09TUQgjZr96NscV3QoWg8Fm3IZhWFmQRIZUPw24NvMRJcm3YMbV5JQTkL+2sBDyqinNeVThcJ7sP4LwRZcWpnNwGQDmtKALgwWnbUcIriutzSiivSN1FuwswRkVhMmnSsNWAE7poQElJJCOs4BcLVYzAf0mXhj2AITUwutoOvwFkgUct4Ywl2AoIjDEVx+8BdtI1oSWpjXcvABS2UDfao5OaTsBfABGbOU8AIyhQEV40wZ5faVARoedwgjAbfTI4J5t1/A7Qz+ovVuBSyb0C4HZjv+zB9T4ggdJaT/YlwMH6NUX1ZYJYeg4oWK3TV6AMkxGUwYj27pzXANv7pOAACGVc++YVAK2xDsQ+daBUVW58ewNwozsHtOUyvZ0b8cJEBan15owweEhJHxzzBeCmOA26BYcr8/ZmRcT4HAAmPP/eOncE5y5Jdeep5LK+bhqRHYGUHA+gJqJ/DoAt3IRtP+MATtQ8PAIMS6rh2TxgXjiJbwDtDWDIh8Dvo/kPoOMcvLMELes2driXfxkAuQwS15IVzwJ1+aGJ0isTQfDnvC5LhgD/VXJsvD3kG2+xEGocysOTQx5iBxWm6XSMzmI9YGAqvfLpPH/tpvyBmxZ0O2kTB8b0PqZcW39NEuN+bc48n64CrXo70DyErR3cYo6mwHwt4+iuGQQttM5FFVfzF6EPkCro61ThVufV4WqMdLPtLUh/nhX62BoAJlSzg4YFZOyjAatCshPmqQZre0JFKEqwKO+mFEGSaXlRkA0APurOp+ChjYlRyyVd3yvwsOhbDHvImOCz0JFo1UAGofQWAJ+y06Y3RjV8WX9XwUEVgq4Zw5xM/hTd8lIkVyWTlriokFgxSS7KtY7DvsYLwxKnQ1fCKORuWpFKgtmvAEZAK17kfgVWhwCgsL6Kw87ODuMKtOaXrVbYMXS8hg7lK1Vo2Dj0LQy2sIyQj/b/DHCySeXuC1oFpAg1rxqvDJhNg5mFMpYNKVoTxnfadxt6JQVd+sLOxKmTKHq6JjsfdSvrS+fYmuTte/cD62M0Wilwo5D86KbcR/s+XgCptyGddR5hYMTg3r2AuNH6gGEw5Qh3+SbgxitghMg/TzggeDu4H91wHMbx9naxBuBZ3Y/4h1eoLeADd7QD8P8ALFeoT2qQL4GfAkD5Vyjauw/9VnHyuYpOO9f/wY8hbgQZ9q5//F50AA7AATgAB+AA/EcAfwMe+SaoprUfzAAAAABJRU5ErkJggg==",
    fills: true,
  },
  fyers: {
    kind: "picture",
    source: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAMAAADVRocKAAAAYFBMVEUAAABDavVCa/FUVf9CaPNHcP9CafM+fv5/f/8A//8AAP89ZfZCafREaPlCaPJBaPMAf/8AVf9Vqv8/X/szZsw/b/c/afBVVapHcPQAf38/f78AAAAAAAAAAAAAAAAAAABGfKHQAAAAIHRSTlMA/jUDTv9wBAIBARjTGJKxAgMDDQUgRAMZAgQAAAAAALU/RBIAAAIqSURBVHja7ZnZcsMgDEVV8CK2mCbd//9Dq8aNTZ2AUQoz7Qz3NZZOZCEJjQGamv6+PkaONIBmGYz1IxhYegN441nAoedIAAiWwQSjfWDoC8B53jqAriKgHwCkmuoB7IggWRZMgCD3gJTnOgDKMPkH1K5WBELjVyVIGPoaAMrw8VxqSklbA2BH9T4Xs8w/qhxAd87AWZh9VBkA61+XfoTZVgyAgBWQf1SzAf0BMGipqE3pCIwOAaBBdFEdYoBD3EaQS/hJiKuLAbqE0ZVDlFHFAXEbzB95MhWBLDBTG2CTe/S4kfFxgDd4Jc2P4a5jGjm7TtzQEAMMt552iZp63O3bGa0iBaD+NPW/A9AYSyV+dz7vAuzodfpMpufzLkDQe06mme5h/f2AzRS4nQXxmwiM2u1yx+RwSwN2MjxL+dQlJg2gq2hGHSeLIQ0Qeb1JJoohBcjI8FIM9h6APensOWZGs8i5eC9yzgTiNL27uimjUWu1alRxAP24SreZ3AAN0AAN0AAN0ABpwEsM8FIEAIjrVTIE9BMiFAEEf/pHBALKAMK9KgBkLQN5Uv5krwH25FWpjxjryhAAup11j/mSvveqBUDLgCznH1C5bQROYUHAkucLoGCG1/05BExK6qKASzFcAMVKYLs/zwDK8LH49zbljb0ArClXApuuOgO6whkO9ufzh7qpjn/an5/nCJ41Qh0CDLS4dgNU8k/V8ETLtnnS8I+lWft8U9M/0SdpdyH7+UXQ3gAAAABJRU5ErkJggg==",
    fills: false,
  },
  dhan: {
    kind: "picture",
    source: "data:image/png;base64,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",
    fills: false,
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
