import React from "react";
import SharedProfileModal from "./SharedProfileModal";

export default function ClientProfile(props) {
  return <SharedProfileModal {...props} roleKey="client" />;
}
