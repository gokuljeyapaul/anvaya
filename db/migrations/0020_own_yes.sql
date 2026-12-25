-- Inviting somebody opens what is private between the two, but it isn't a yes to a copied voice. False is the safe side.
alter table member_confirmation add column said_themselves boolean not null default false;
-- Until now both were kept alike, so a yes from somebody who invited them counts as no more than that.
update member_confirmation said set said_themselves = true
 where not said.is_them
    or not exists (
         select 1 from circle_member place
          where place.circle_id = said.circle_id and place.person_id = said.person_id and place.invited_by = said.said_by)
   and not exists (
         select 1 from invitation
          where invitation.circle_id = said.circle_id and invitation.person_id = said.person_id
            and invitation.invited_by = said.said_by and invitation.joined_at is not null);
