"use client";

import { useMemo } from "react";
import { useBoard } from "../board-context";

// Who can be tagged on this board (active people who can see it, other than
// you), and a lookup that gives each tagged person's current name.
export function useMentionPeople() {
  const { board, currentUserId } = useBoard();
  return useMemo(() => {
    const audience = new Set(board.audience);
    return {
      everyone: board.users,
      candidates: board.users.filter((u) => u.active && audience.has(u.id) && u.id !== currentUserId),
      nameOf: (id: string) => {
        const u = board.users.find((x) => x.id === id);
        return u ? (u.name ?? u.email) : undefined;
      },
    };
  }, [board.users, board.audience, currentUserId]);
}
