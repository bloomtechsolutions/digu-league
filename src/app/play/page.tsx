import { redirect } from "next/navigation";

/** The lobby now lives on the home screen. */
export default function PlayLobby() {
  redirect("/");
}
