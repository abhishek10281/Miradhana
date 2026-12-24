"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useAppHref } from "@/lib/useAppPath";

/** A link to one of Miradhana's pages, by its plain address. Use it instead of Next's Link everywhere inside the app, so a visitor to the demo stays in the demo. */
export function AppLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const appHref = useAppHref();
  return <Link href={appHref(href)} {...rest} />;
}
