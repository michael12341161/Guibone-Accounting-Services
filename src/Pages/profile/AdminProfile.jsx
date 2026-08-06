import React from "react";
import SharedProfileModal from "./SharedProfileModal";

export default function AdminProfile(props) {
  return <SharedProfileModal {...props} roleKey="admin" />;
}
