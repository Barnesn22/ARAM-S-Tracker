import React from "react";
import MatchCard from "./MatchCard.jsx";

const MatchHistory = React.memo(({ matches = [], champByKey, itemMap, augmentMap, onParticipantSelect }) => {
  return (
    <div>
      {matches.map(match => (
        <MatchCard
          key={match.match_id}
          match={match}
          champByKey={champByKey}
          itemMap={itemMap}
          augmentMap={augmentMap}
          onParticipantSelect={onParticipantSelect}
        />
      ))}
    </div>
  );
});

export default MatchHistory;
