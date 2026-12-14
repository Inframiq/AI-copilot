"use client";
import { useQuery } from "@tanstack/react-query";
import { careerProfileQuery } from "@/lib/reveal";
import type { CareerProfile } from "@/lib/career-profile-client";

/** The details asked for at sign-up (name, email, experience level) aren't
 * there yet. The rest of the profile is the user's to fill in when they
 * like, and never counts here. */
export function lacksBasics(profile: CareerProfile | null): boolean {
  return !profile?.contact?.name?.trim();
}

/** "missing" only when the profile has been read and they aren't in it: a
 * read that failed never locks anyone out of the app. */
export function useBasics(): "pending" | "missing" | "done" {
  const { data, isPending } = useQuery(careerProfileQuery);
  if (isPending) return "pending";
  return data !== undefined && lacksBasics(data) ? "missing" : "done";
}
