CREATE TABLE answers (room TEXT NOT NULL, player TEXT NOT NULL, round INTEGER NOT NULL, choice INTEGER NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (room, player, round));
