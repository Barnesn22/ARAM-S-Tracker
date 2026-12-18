import React from "react";
import MatchCard from "./MatchCard.jsx";

const MatchHistory = React.memo(({ matches = [], champByKey, onParticipantSelect }) => {
  return (
    <div>
      {matches.map(match => (
        <MatchCard
          key={match.match_id}
          match={match}
          champByKey={champByKey}
          onParticipantSelect={onParticipantSelect}
        />
      ))}
    </div>
  );
});

export default MatchHistory;
