-- Historical reconciliation marker for the production reapplication of household_state_sync.
-- Production recorded 20261014000000 as a rollback and reapplied the original
-- household state schema at this version. Clean installations already create
-- that schema at 20261014000000 and apply subsequent security migrations.
-- Do not replay the original functions here: that would undo newer guards.
-- Do not replay the historical rollback: it would delete household state.
select 1;
