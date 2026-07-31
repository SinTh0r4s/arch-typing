- Access dependency returns returnType of function instead of the function itself
- modules are not properly resolved (enum.Enum as Enum, abc.ABC as ABC, os.path as ..path) (compare enum.Flag: it is
  correctly resolved for call_dependency, but not for access_dependency)
- namespace name contains fullname
